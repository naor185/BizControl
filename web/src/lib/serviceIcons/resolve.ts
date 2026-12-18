// The services' icons — the one engine that picks them (the owner, 2026-12-18, "Smart Icons": "the owner defines the
// service, BizControl picks the icon by itself"). Pure data and functions, no imports — every screen uses this file
// (the services page, the appointment window), and `node --test resolve.check.mjs` runs it as is. The pictures for
// the keys: ./icons.tsx. What the owner chose per service (auto / custom / none) is kept on the service (the server).
//
// How a name finds its icon, in order — the first that answers wins:
//   1. exact     — the whole name is a known term ("לק ג'ל" → nail-polish)
//   2. keyword   — a known term inside the name; the strongest, then the longest ("קעקוע ריאליסטי גדול" → tattoo)
//   3. context   — a word that means different things in different fields ("מילוי": nails → nail-polish,
//                  aesthetics → injection) — the field of the service's category, else of the business
//   4. category  — the category's own icon (a service "מילוי" under "ציפורניים")
//   5. business  — the business's field ("סשן" in a tattoo studio → tattoo)
//   6. default   — the plain service icon; never an unrelated one
// Hebrew and English; spellings with or without ׳/'/״, final letters, a prefix letter (ו/ה/ב/ל/מ/ש/כ) and the
// common endings (ים/ות/י/ה…) are all the same word. Nothing is sent anywhere — no AI, no network.

// ── The library: every icon, by field (the picker shows them in these groups) ────────────────────────────────────
export const ICONS_BY_DOMAIN = {
    tattoo: ["tattoo", "fine-line", "realism", "blackwork", "geometric", "color-tattoo", "lettering", "cover-up", "tattoo-removal", "design", "touch-up"],
    piercing: ["ear", "nose", "hoop", "jewelry"],
    nails: ["nail-polish", "manicure", "pedicure"],
    beauty: ["face", "lotus", "injection", "drops", "glow", "spray-tan", "makeup", "sun"],
    lashes: ["eyelash", "brows"],
    laser: ["laser", "ipl", "cryo"],
    fitness: ["dumbbell", "strength", "cardio", "spinning", "hiit", "challenge", "training-plan"],
    pilates: ["pilates", "reformer", "meditation", "breathing"],
    hair: ["scissors", "hair-dryer", "hair-color", "straightening"],
    barber: ["razor"],
    spa: ["massage", "bath", "sauna"],
    physio: ["physio", "rehab", "balance", "sports-injury"],
    nutrition: ["nutrition", "meal-plan", "weight", "meal"],
    health: ["medical", "pill", "lab-test", "natural"],
    dental: ["dental"],
    psychology: ["therapy", "support"],
    photo: ["camera", "studio", "video"],
    education: ["course", "lesson", "workshop"],
    business: ["business", "partnership", "growth", "idea", "goals"],
    pets: ["pets", "dog", "cat"],
    car: ["car", "car-wash", "repair"],
    general: ["general", "meeting", "consult", "checkup", "star", "other", "gift", "package", "user", "users", "heart", "crown", "home", "baby"],
} as const;

export type Domain = keyof typeof ICONS_BY_DOMAIN;
export type IconKey = (typeof ICONS_BY_DOMAIN)[Domain][number];
export type IconMode = "auto" | "custom" | "none";

export const DOMAINS = Object.keys(ICONS_BY_DOMAIN) as Domain[];
export const ICON_DOMAIN = Object.fromEntries(
    DOMAINS.flatMap(d => (ICONS_BY_DOMAIN[d] as readonly IconKey[]).map(k => [k, d])),
) as Record<IconKey, Domain>;
export const ICON_KEYS = Object.keys(ICON_DOMAIN) as IconKey[];

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function isIconKey(key: unknown): key is IconKey {
    return typeof key === "string" && own(ICON_DOMAIN, key);
}

/** Each field's own icon — for a service whose name says nothing, in a business of that field */
export const DOMAIN_ICON: Record<Domain, IconKey> = {
    tattoo: "tattoo", piercing: "ear", nails: "nail-polish", beauty: "lotus", lashes: "eyelash", laser: "laser",
    fitness: "dumbbell", pilates: "pilates", hair: "scissors", barber: "razor", spa: "massage", physio: "physio",
    nutrition: "nutrition", health: "medical", dental: "dental", psychology: "therapy", photo: "camera",
    education: "course", business: "business", pets: "pets", car: "car", general: "general",
};

/** The business types (app/data/business_types.py) → their field */
export const BUSINESS_DOMAIN: Record<string, Domain> = {
    tattoo: "tattoo", barber: "barber", hair: "hair", nails: "nails", spa: "beauty", laser: "laser", massage: "spa",
    pilates: "pilates", gym: "fitness", medical: "health", dental: "dental", psychology: "psychology",
    photography: "photo", clothing: "general", pharmacy: "health", florist: "general", other: "general",
};

// ── The words: [icon, terms, strength] — a stronger term wins over a longer one (a tattoo's style says less than
//    "קעקוע" itself; a piercing's place says more than "פירסינג") ─────────────────────────────────────────────────
type Entry = readonly [IconKey, readonly string[], number?];

export const TERMS: readonly Entry[] = [
    // tattoo — "קעקוע" is the head word: "קעקוע ריאליסטי" is a tattoo
    ["tattoo", ["קעקוע", "קעקועים", "קיעקוע", "טאטו", "טטו", "tattoo", "tattoos", "tattooing", "שרוול", "sleeve", "סשן קעקוע", "קעקוע קטן", "קעקוע גדול"], 2],
    ["cover-up", ["כיסוי קעקוע", "כיסוי קעקועים"], 2],
    ["tattoo-removal", ["הסרת קעקוע", "הסרת קעקועים", "הבהרת קעקוע", "tattoo removal"], 2],
    ["design", ["עיצוב קעקוע", "סקיצה לקעקוע"], 2],
    ["touch-up", ["תיקון קעקוע", "ריענון קעקוע", "רענון קעקוע", "השלמת קעקוע", "tattoo touch up"], 2],
    ["fine-line", ["פיין ליין", "פיינליין", "fine line", "fineline", "קו דק", "קווים דקים"]],
    ["realism", ["ריאליזם", "ריאליסטי", "ריאליסטית", "realism", "realistic", "מיקרו ריאליזם", "micro realism", "פורטרט", "portrait"]],
    ["blackwork", ["בלאקוורק", "בלאק וורק", "blackwork", "black work", "דוטוורק", "dotwork", "שחור אפור", "black and grey"]],
    ["geometric", ["גיאומטרי", "גאומטרי", "גיאומטריה", "geometric", "מנדלה", "mandala"]],
    ["color-tattoo", ["קעקוע צבעוני", "קעקועים צבעוניים", "color tattoo"], 2],
    ["color-tattoo", ["watercolor", "ווטרקולור", "אקוורל"]],
    ["lettering", ["כיתוב", "כיתובים", "אותיות", "lettering", "script", "קליגרפיה", "calligraphy"]],
    ["cover-up", ["כיסוי", "cover up", "coverup", "קאבר"]],
    ["design", ["סקיצה", "סקיצות", "sketch", "שרטוט"]],
    ["touch-up", ["touch up", "touchup"]],

    // piercing — "פירסינג" alone is the ear; the place pierced says more
    ["ear", ["פירסינג", "פירסינגים", "piercing", "piercings", "ניקוב", "ניקוב אוזניים", "ear piercing"], 0],
    ["ear", ["אוזן", "אוזניים", "הליקס", "טראגוס", "טרגוס", "קונץ", "קונצ", "דאית", "דייט", "רוק", "תנוך", "לוב", "לוב בודד", "זוג לוב", "אינדסטריאל", "אורביטל", "סנאג", "helix", "tragus", "conch", "daith", "rook", "lobe", "industrial", "snug", "ear"]],
    ["nose", ["נזם", "אף", "באף", "האף", "ספטום", "ברידג", "nostril", "nose", "septum", "bridge"]],
    // (not "שפה" / "לשון" alone — they are also "a language")
    ["hoop", ["טבור", "פופיק", "navel", "belly button", "פירסינג בשפה", "פירסינג שפה", "lip piercing", "פירסינג בלשון", "פירסינג לשון", "tongue piercing", "מדוזה", "medusa", "מונרו", "monroe", "לאברט", "labret", "פטמה", "nipple", "דרמל", "dermal", "eyebrow piercing", "פירסינג בגבה"]],
    ["jewelry", ["תכשיט", "תכשיטים", "החלפת תכשיט", "jewelry", "jewellery", "jewel", "עגיל", "עגילים"]],

    // nails
    // "לק" says nails whatever comes with it ("לק צבעוני", "לק + פדיקור")
    ["nail-polish", ["לק", "לק ג'ל", "shellac", "שלאק", "gel polish", "nail polish"], 2],
    ["nail-polish", ["ג'ל בידיים", "ציפורניים", "ציפורן", "ציפורנים", "בניית ציפורניים", "בנייה באקריל", "בנייה בג'ל", "מילוי ג'ל", "מילוי אקריל", "אקריל", "acrylic", "nails", "nail", "gel polish", "nail polish", "shellac", "שלאק", "פוליגל", "polygel", "לק רגיל", "הסרת לק", "nail art", "ציור על ציפורניים", "פרנץ", "french", "קישוט ציפורניים"]],
    ["manicure", ["מניקור", "מניקורים", "manicure", "ידיים", "טיפול ידיים", "hand care"]],
    ["pedicure", ["פדיקור", "pedicure", "רגליים", "כפות רגליים", "טיפול רגליים", "foot care", "רפלקסולוגיה", "reflexology"]],

    // beauty & aesthetics
    ["face", ["טיפול פנים", "טיפולי פנים", "פנים", "פציאל", "facial", "facials", "face", "ניקוי פנים", "ניקוי עור", "עור", "skin", "skincare", "אקנה", "acne", "פילינג", "peeling", "peel", "מיקרודרמבריישן", "microdermabrasion", "הידרה פייסל", "hydrafacial"]],
    ["lotus", ["אסתטיקה", "אסתטיקאית", "קוסמטיקה", "קוסמטיקאית", "cosmetics", "aesthetics", "esthetics", "beauty", "יופי", "טיפוח"]],
    ["injection", ["בוטוקס", "botox", "פילר", "פילרים", "filler", "fillers", "הזרקה", "הזרקות", "injection", "injections", "חומצה היאלורונית", "מזותרפיה", "mesotherapy", "prp"]],
    ["drops", ["לחות", "hydration", "סרום", "serum", "מסכה", "מסכות", "mask"]],
    ["glow", ["הבהרה", "זוהר", "glow", "brightening", "הצערה", "anti aging", "אנטי אייג'ינג", "מיצוק", "firming"]],
    ["spray-tan", ["שיזוף בהתזה", "שיזוף בספריי", "spray tan", "ספריי טן"]],
    ["makeup", ["איפור", "מייקאפ", "makeup", "make up", "איפור ערב", "איפור כלה", "איפור קבוע", "permanent makeup", "pmu"]],
    ["sun", ["שיזוף", "tanning", "solarium", "סולריום"]],

    // lashes & brows
    ["eyelash", ["ריסים", "ריס", "הלחמת ריסים", "הארכת ריסים", "הרמת ריסים", "צביעת ריסים", "lash", "lashes", "eyelash", "eyelashes", "lash lift", "lash extensions", "לש ליפט"]],
    ["brows", ["גבות", "גבה", "עיצוב גבות", "הרמת גבות", "מיקרובליידינג", "microblading", "brow", "brows", "eyebrow", "eyebrows", "brow lamination", "למינציה", "שעוות גבות"]],

    // laser
    ["laser", ["לייזר", "laser", "הסרת שיער", "הסרת שיער בלייזר", "hair removal", "laser hair removal", "אלקטרוליזה", "electrolysis", "שעווה", "שעוות", "waxing", "wax"]],
    ["ipl", ["ipl", "פיגמנטציה", "pigmentation", "כתמים", "נימים", "הצערת עור", "rejuvenation", "רדיו פרקוונסי", "radio frequency"]],
    ["cryo", ["קריו", "cryo", "קריוליפוליזה", "הקפאת שומן", "coolsculpting", "קירור"]],

    // fitness — "אימון" alone is the field's (context); these say which
    ["dumbbell", ["אימון אישי", "אימונים אישיים", "אימון פרטי", "personal training", "personal trainer", "כושר", "fitness", "חדר כושר", "gym", "מאמן כושר", "trx", "קרוספיט", "crossfit", "פונקציונלי", "functional"]],
    ["strength", ["כוח", "אימון כוח", "strength", "חיטוב", "toning", "משקולות", "weights", "bodybuilding", "פיתוח גוף"]],
    ["cardio", ["אירובי", "קרדיו", "cardio", "aerobic", "ריצה", "running", "זומבה", "zumba", "ריקוד", "dance"]],
    ["spinning", ["ספינינג", "spinning", "אופניים", "cycling"]],
    ["hiit", ["hiit", "היט", "אינטרוולים", "interval", "טבטה", "tabata", "בוטקמפ", "bootcamp", "boot camp"]],
    ["challenge", ["אתגר", "challenge", "תחרות", "competition"]],
    ["training-plan", ["תוכנית אימון", "תוכנית אימונים", "תכנית אימון", "training plan", "workout plan"]],
    ["users", ["אימון קבוצתי", "אימונים קבוצתיים", "שיעור קבוצתי", "group class", "group training"]],

    // pilates, yoga, movement
    ["pilates", ["פילאטיס", "pilates", "יוגה", "yoga", "מזרן", "פילאטיס מזרן", "mat pilates", "תנועה", "movement", "גמישות", "stretching", "מתיחות", "barre"]],
    ["reformer", ["רפורמר", "reformer", "פילאטיס מכשירים", "פילאטיס על מכשירים", "cadillac", "קדילק"]],
    ["meditation", ["מדיטציה", "meditation", "מיינדפולנס", "mindfulness", "הרפיה", "relaxation"]],
    ["breathing", ["נשימות", "נשימה", "breathing", "breathwork", "פראנאיאמה"]],

    // hair — "תספורת" is the head word: "תספורת + גוונים" is a haircut
    ["scissors", ["תספורת", "תספורות", "תספורת גבר", "תספורת גברים", "תספורת אישה", "תספורת נשים", "תספורת ילד", "תספורת ילדים", "haircut", "haircuts", "hair cut"], 2],
    ["scissors", ["גזירה", "קצוות", "עיצוב שיער", "שיער", "hair", "hairstyling", "תסרוקת", "תסרוקות", "תסרוקת ערב", "updo", "פאה", "פאות", "תוספות שיער", "extensions", "הארכות שיער", "חפיפה"]],
    ["hair-dryer", ["פן", "בייביליס", "בייבליס", "blow dry", "blowdry", "blowout", "פן ועיצוב", "סלסול"]],
    ["hair-color", ["צבע שורש", "צבע לשיער", "צביעת שיער", "גוונים", "גוון", "הבהרת שיער", "בליאז", "בלייאז", "balayage", "highlights", "hair color", "hair colour", "ombre", "אומברה", "טונר", "toner"]],
    ["straightening", ["החלקה", "החלקות", "החלקה יפנית", "החלקת קרטין", "קרטין", "keratin", "straightening", "סלסול קבוע", "perm", "תלתלים", "curls", "טיפול לשיער", "בוטוקס לשיער", "hair treatment"]],

    // barbershop
    ["razor", ["זקן", "עיצוב זקן", "סידור זקן", "גילוח", "גילוח בתער", "תער", "beard", "beard trim", "shave", "shaving", "razor", "פייד", "fade", "ברבר", "barber"]],

    // spa & massage
    ["massage", ["עיסוי", "עיסויים", "מסאז", "massage", "massages", "עיסוי שוודי", "שוודי", "swedish", "רקמות עמוקות", "deep tissue", "אבנים חמות", "hot stones", "שיאצו", "shiatsu", "תאילנדי", "thai", "ניקוז לימפטי", "לימפטי", "lymphatic", "ספא", "spa", "יום ספא", "spa day"]],
    ["bath", ["ג'קוזי", "jacuzzi", "אמבטיה", "bath", "בוץ", "mud", "חמאם", "hammam"]],
    ["sauna", ["סאונה", "sauna", "אדים", "steam"]],

    // physiotherapy
    ["physio", ["פיזיותרפיה", "פיזיו", "physio", "physiotherapy", "physical therapy", "טיפול תנועתי", "ריפוי בעיסוק", "occupational therapy", "כירופרקטיקה", "כירופרקט", "chiropractic", "chiropractor", "אוסטאופתיה", "osteopathy"]],
    ["rehab", ["שיקום", "rehabilitation", "rehab", "גב", "back pain", "ברך", "knee", "כתף", "shoulder", "עמוד שדרה", "spine", "יציבה", "posture"]],
    ["balance", ["שיווי משקל", "balance", "גיל הזהב", "seniors", "הליכה", "walking"]],
    ["sports-injury", ["פציעה", "פציעות", "פציעת ספורט", "sports injury", "injury", "קינזיו", "kinesio", "טייפינג", "taping", "דיקור יבש", "dry needling"]],

    // nutrition
    ["nutrition", ["תזונה", "תזונאי", "תזונאית", "דיאטנית", "דיאטן", "ייעוץ תזונתי", "nutrition", "nutritionist", "dietitian", "diet", "דיאטה", "תזונה נכונה"]],
    ["meal-plan", ["תפריט", "בניית תפריט", "תפריט אישי", "meal plan", "menu", "מתכונים", "recipes"]],
    ["weight", ["שקילה", "ירידה במשקל", "משקל", "weight loss", "weigh in", "הרזיה", "מעקב משקל"]],
    ["meal", ["ארוחה", "ארוחות", "meal", "meals", "הכנת אוכל", "meal prep", "בישול", "cooking"]],

    // health
    ["medical", ["בדיקה רפואית", "רפואה", "רופא", "רופאה", "doctor", "medical", "קליניקה", "clinic", "אחות", "nurse", "רפואי"]],
    ["pill", ["תרופה", "תרופות", "medication", "ויטמינים", "vitamins", "תוסף תזונה", "תוספי תזונה", "supplements"]],
    ["lab-test", ["בדיקת דם", "בדיקות דם", "blood test", "מעבדה", "lab", "lab test"]],
    ["natural", ["רפואה טבעית", "נטורופתיה", "naturopathy", "רפואה סינית", "דיקור", "acupuncture", "הומאופתיה", "homeopathy", "צמחי מרפא", "herbal", "טיפול טבעי", "הוליסטי", "holistic", "רייקי", "reiki"]],

    // dental
    ["dental", ["שיניים", "שן", "שיננית", "dental", "dentist", "teeth", "tooth", "הלבנת שיניים", "teeth whitening", "whitening", "ניקוי אבנית", "אבנית", "יישור שיניים", "braces", "סתימה", "עקירה", "extraction", "השתלה", "שתל", "implant", "implants", "אורתודונטיה", "orthodontics"]],

    // psychology & coaching
    ["therapy", ["פסיכולוג", "פסיכולוגית", "פסיכולוגיה", "psychology", "psychologist", "פסיכותרפיה", "psychotherapy", "טיפול רגשי", "טיפול פסיכולוגי", "cbt", "emdr", "הדרכת הורים", "parent guidance"]],
    ["support", ["ליווי", "ליווי אישי", "coaching", "קואצ'ינג", "קואוצ'ינג", "מנטורינג", "mentoring", "הנחיה"]],

    // photography — "צילום" is the head word
    ["camera", ["צילום", "צילומים", "צלם", "צלמת", "photo", "photos", "photography", "photographer", "photoshoot", "photo shoot", "סשן צילומים", "צילומי תדמית", "צילום אירועים", "headshots"], 2],
    ["video", ["צילום וידאו", "צילומי וידאו"], 2],
    ["camera", ["תדמית", "תמונות", "headshot", "בוק", "אירוע", "אירועים", "event", "events"]],
    ["studio", ["צילומי סטודיו", "צילום בסטודיו", "studio shoot", "השכרת סטודיו", "studio rental"]],
    ["video", ["וידאו", "וידיאו", "video", "videos", "קליפ", "clip", "רילס", "reels", "שיחת וידאו"]],

    // education
    ["course", ["קורס", "קורסים", "course", "courses", "הכשרה", "הכשרות", "certification", "השתלמות", "academy", "אקדמיה", "התמחות", "apprenticeship"]],
    ["lesson", ["שיעור פרטי", "שיעורים פרטיים", "private lesson", "הדרכה", "tutorial", "מורה", "teacher", "tutor", "תרגול", "practice"]],
    ["workshop", ["סדנה", "סדנא", "סדנאות", "workshop", "workshops", "הרצאה", "lecture", "סמינר", "seminar", "וובינר", "webinar"]],

    // business consulting
    ["business", ["ייעוץ עסקי", "יעוץ עסקי", "business", "business consulting", "עסקי", "אסטרטגיה", "strategy", "שיווק", "marketing", "מיתוג", "branding"]],
    ["partnership", ["ליווי עסקי", "שותפות", "partnership", "חוזה", "contract", "משא ומתן", "negotiation"]],
    ["growth", ["צמיחה", "growth", "מכירות", "sales", "פיננסי", "finance", "הנהלת חשבונות", "bookkeeping", "תקציב", "budget"]],
    ["idea", ["רעיון", "רעיונות", "idea", "ideas", "סיעור מוחות", "brainstorm", "קריאייטיב", "creative"]],
    ["goals", ["מטרות", "יעדים", "goals", "תכנון", "planning"]],

    // pets
    ["pets", ["בעלי חיים", "חיות", "חיית מחמד", "pet", "pets", "grooming", "טיפוח כלבים", "וטרינר", "vet", "veterinary"]],
    ["dog", ["כלב", "כלבים", "dog", "dogs", "גור", "puppy", "אילוף", "dog training", "טיול כלבים", "dog walking", "פנסיון", "boarding"]],
    ["cat", ["חתול", "חתולים", "cat", "cats", "חתלתול", "kitten"]],

    // car
    ["car-wash", ["שטיפת רכב", "רחיצת רכב", "car wash", "carwash", "דיטיילינג", "detailing", "ניקוי רכב", "ניקוי פנים רכב", "פנים הרכב"]],
    ["repair", ["מוסך", "garage", "תיקון רכב", "טיפול רכב", "טיפול שנתי", "מכונאי", "mechanic", "צמיגים", "tires", "tyres", "החלפת שמן", "oil change", "פחחות", "bodywork"]],
    ["car", ["רכב", "רכבים", "מכונית", "אוטו", "car", "cars", "vehicle", "ציפוי ננו", "ceramic coating", "פוליש", "polish"]],

    // a consultation or a follow-up about a tattoo is the consultation / the follow-up
    ["consult", ["ייעוץ לקעקוע", "ייעוץ קעקוע", "פגישת ייעוץ לקעקוע", "tattoo consultation"], 2],
    ["checkup", ["ביקורת אחרי קעקוע", "ביקורת קעקוע", "ביקורת לקעקוע"], 2],

    // general — last, so a field's own word wins a tie
    ["meeting", ["פגישה", "פגישות", "פגישת היכרות", "היכרות", "meeting", "meetings"]],
    ["consult", ["ייעוץ", "יעוץ", "התייעצות", "פגישת ייעוץ", "שיחת ייעוץ", "consultation", "consult", "advice"]],
    ["checkup", ["ביקורת", "ביקורות", "מעקב", "בדיקת מעקב", "ביקורת החלמה", "follow up", "followup", "check up", "checkup"]],
    ["star", ["vip", "פרימיום", "premium"]],
    ["crown", ["כלה", "כלות", "bride", "bridal", "חתונה", "wedding"]],
    ["gift", ["שובר", "שוברים", "שובר מתנה", "גיפט קארד", "גיפט", "מתנה", "gift", "gift card", "voucher"]],
    ["package", ["חבילה", "חבילות", "package", "bundle", "כרטיסייה", "כרטיסיה", "מנוי", "membership", "punch card"]],
    ["user", ["אישי", "פרטי", "private", "one on one", "אחד על אחד"]],
    ["users", ["קבוצתי", "קבוצה", "קבוצתית", "קבוצות", "group"]],
    ["heart", ["זוגי", "זוגית", "זוג", "לזוג", "couple", "couples"]],
    ["home", ["ביקור בית", "בבית הלקוח", "הגעה עד הבית", "home visit", "house call"]],
    ["baby", ["תינוק", "תינוקות", "ילדים", "ילד", "ילדה", "kids", "kid", "children", "baby", "newborn", "ניובורן"]],
    ["other", ["אחר", "other", "שונות", "misc"]],
    ["general", ["שירות", "שירותים", "service", "services", "כללי", "general"]],
];

/** Words that mean different things in different fields — the field decides (missing = the field's own icon) */
export const CONTEXT: readonly (readonly [readonly string[], Partial<Record<Domain, IconKey>>])[] = [
    [["מילוי", "fill", "fills", "refill"], { nails: "nail-polish", beauty: "injection", dental: "dental", lashes: "eyelash", tattoo: "touch-up" }],
    [["בנייה", "בניה", "build", "builder"], { nails: "nail-polish", fitness: "strength" }],
    [["תיקון", "תיקונים", "fix", "repair"], { nails: "nail-polish", tattoo: "touch-up", car: "repair", hair: "scissors", lashes: "eyelash", piercing: "jewelry" }],
    [["הסרה", "removal", "remove"], { laser: "laser", tattoo: "tattoo-removal", nails: "nail-polish", beauty: "glow", lashes: "eyelash", piercing: "jewelry" }],
    [["צבע", "צביעה", "color", "colour", "paint"], { hair: "hair-color", barber: "hair-color", tattoo: "color-tattoo", nails: "nail-polish", lashes: "brows" }],
    [["ג'ל", "gel"], { nails: "nail-polish", hair: "scissors" }],
    [["עיצוב", "design", "styling"], { tattoo: "design", hair: "scissors", barber: "razor", lashes: "brows", nails: "nail-polish", business: "idea", photo: "studio" }],
    [["ניקוי", "ניקיון", "cleaning", "clean"], { beauty: "face", car: "car-wash", dental: "dental", piercing: "jewelry", pets: "pets" }],
    [["שטיפה", "רחצה", "wash", "washing"], { car: "car-wash", pets: "bath", hair: "scissors" }],
    [["טיפול", "טיפולים", "treatment", "treatments", "therapy"], { psychology: "therapy", car: "repair", beauty: "face", hair: "straightening" }],
    [["אימון", "אימונים", "training", "workout", "workouts"], { fitness: "dumbbell", pilates: "pilates", physio: "physio", pets: "dog", education: "lesson" }],
    [["שיעור", "שיעורים", "class", "classes"], { pilates: "pilates", fitness: "users", education: "lesson" }],
    [["סשן", "session", "sessions"], {}],
    [["בדיקה", "בדיקות", "check", "test", "exam"], { health: "lab-test", car: "repair", dental: "dental", general: "checkup", beauty: "face" }],
    [["הרמה", "lift", "lifting"], { lashes: "eyelash", beauty: "glow" }],
    [["החלפה", "החלפת", "replacement", "change"], { piercing: "jewelry", car: "repair" }],
    [["חידוש", "רענון", "ריענון", "refresh", "renew"], { tattoo: "touch-up", nails: "nail-polish", lashes: "eyelash" }],
    [["סט", "set", "full set"], { lashes: "eyelash", nails: "nail-polish" }],
    [["קטן", "גדול", "בינוני", "ארוך", "קצר", "מלא", "חלקי", "small", "medium", "large", "big", "short", "long", "full", "partial"], {}],
];

/** The words that name a field — for a category's name or the business's own field */
const DOMAIN_WORDS: Partial<Record<Domain, readonly string[]>> = {
    tattoo: ["קעקוע", "קעקועים", "טאטו", "tattoo", "tattoos"],
    piercing: ["פירסינג", "piercing"],
    nails: ["ציפורניים", "ציפורן", "מניקור", "פדיקור", "לק", "nails", "nail", "manicure", "pedicure"],
    beauty: ["יופי", "אסתטיקה", "קוסמטיקה", "טיפוח", "טיפולי יופי", "טיפולי פנים", "פנים", "beauty", "aesthetics", "cosmetics", "skin", "skincare"],
    lashes: ["ריסים", "גבות", "ריסים וגבות", "lashes", "brows"],
    laser: ["לייזר", "הסרת שיער", "laser", "hair removal"],
    fitness: ["כושר", "אימונים", "ספורט", "fitness", "gym", "sport", "sports"],
    pilates: ["פילאטיס", "יוגה", "תנועה", "pilates", "yoga", "movement"],
    hair: ["שיער", "מספרה", "עיצוב שיער", "hair", "salon"],
    barber: ["ברבר", "ברברשופ", "barber", "barbershop"],
    spa: ["ספא", "עיסוי", "עיסויים", "spa", "massage"],
    physio: ["פיזיותרפיה", "שיקום", "physio", "physiotherapy", "rehab"],
    nutrition: ["תזונה", "nutrition", "diet"],
    health: ["בריאות", "רפואה", "רפואי", "קליניקה", "health", "medical", "clinic", "wellness"],
    dental: ["שיניים", "dental", "teeth"],
    psychology: ["פסיכולוגיה", "טיפול רגשי", "קואצ'ינג", "psychology", "coaching"],
    photo: ["צילום", "photo", "photography"],
    education: ["קורסים", "הדרכה", "הדרכות", "לימודים", "שיעורים", "education", "courses", "academy", "אקדמיה"],
    business: ["עסקי", "ייעוץ עסקי", "business", "consulting"],
    pets: ["בעלי חיים", "חיות", "כלבים", "pets", "dogs"],
    car: ["רכב", "רכבים", "מוסך", "car", "cars", "auto"],
};

// ── Reading a name ──────────────────────────────────────────────────────────────────────────────────────────────────
const FINALS: Record<string, string> = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };

/** "לק ג׳ל - בידיים" → "לק גל בידיימ": lower case, no niqqud or ׳/״/', final letters as the others, one space */
export function normalize(text: string): string {
    return String(text || "")
        .toLowerCase()
        .replace(/[־\-–—_/\\.,:;!?()[\]{}+&|*#~<>=]/g, " ")        // maqaf, hyphens, slashes, punctuation → a space
        .replace(/[֑-ׇ]/g, "")                               // niqqud and cantillation
        .replace(/['׳`’‘"״]/g, "")                                     // ג׳ל = ג'ל = גל; ת״ז = תז
        .replace(/[ךםןףץ]/g, c => FINALS[c])
        .replace(/\s+/g, " ")
        .trim();
}

function tokens(text: string): string[] {
    const n = normalize(text);
    return n ? n.split(" ") : [];
}

const PREFIX = "והבלמשכ";
const ENDINGS = ["ימ", "יימ", "ות", "יות", "י", "ה", "ת", "ית", "s", "es"];

/** One word of the name is the term's word — itself, after one prefix letter, or with a common ending.
 *  A short word (לק, פן, אף) only as itself: "פן" is never inside "פנים". */
function sameWord(t: string, w: string): boolean {
    if (t === w) return true;
    if (w.length < 3) return false;
    const bases = t.length > w.length && PREFIX.includes(t[0]) ? [t, t.slice(1)] : [t];
    // a word ending in ה ties to the next as ת and is many as ות: חבילה → חבילת, חבילות (בדיקה, פגישה, הסרה…)
    const stem = w.endsWith("ה") ? w.slice(0, -1) : null;
    return bases.some(b => b === w || ENDINGS.some(e => b === w + e) || (stem !== null && (b === stem + "ת" || b === stem + "ות")));
}

function hasPhrase(name: string[], term: string[]): boolean {
    for (let i = 0; i + term.length <= name.length; i++) {
        let all = true;
        for (let j = 0; j < term.length; j++) if (!sameWord(name[i + j], term[j])) { all = false; break; }
        if (all) return true;
    }
    return false;
}

type Rule = { icon: IconKey; words: string[]; joined: string; size: number; strength: number; order: number };

const RULES: Rule[] = TERMS.flatMap(([icon, list, strength = 1], order) => list.map(term => {
    const words = tokens(term);
    return { icon, words, joined: words.join(" "), size: words.join("").length, strength, order };
})).filter(r => r.words.length > 0);

const CONTEXT_RULES = CONTEXT.flatMap(([list, byDomain]) => list.map(term => ({ words: tokens(term), byDomain })));

const DOMAIN_RULES = (Object.entries(DOMAIN_WORDS) as [Domain, readonly string[]][])
    .flatMap(([domain, list]) => list.map(term => ({ domain, words: tokens(term), size: normalize(term).length })));

// the terms by their first word — a name's word looks up only the terms it may begin
const BY_FIRST = new Map<string, Rule[]>();
for (const r of RULES) {
    const list = BY_FIRST.get(r.words[0]);
    if (list) list.push(r); else BY_FIRST.set(r.words[0], [r]);
}

/** The words a name's word may stand for — itself, without a prefix letter, without an ending (sameWord decides) */
function forms(t: string): string[] {
    const out = new Set([t]);
    for (const b of t.length > 3 && PREFIX.includes(t[0]) ? [t, t.slice(1)] : [t]) {
        out.add(b);
        for (const e of ENDINGS) if (b.length > e.length + 2 && b.endsWith(e)) out.add(b.slice(0, -e.length));
        if (b.length > 4 && b.endsWith("ות")) out.add(b.slice(0, -2) + "ה");
        if (b.length > 3 && b.endsWith("ת")) out.add(b.slice(0, -1) + "ה");
    }
    return [...out];
}

function better(r: Rule, best: Rule | null): boolean {
    return !best || r.strength > best.strength
        || (r.strength === best.strength && (r.size > best.size || (r.size === best.size && r.order < best.order)));
}

/** The strongest term in the words (then the longest, then the first in the list) */
function bestTerm(name: string[]): Rule | null {
    let best: Rule | null = null;
    for (let i = 0; i < name.length; i++) {
        for (const f of forms(name[i])) {
            for (const r of BY_FIRST.get(f) ?? []) {
                if (i + r.words.length > name.length || !better(r, best)) continue;
                let all = true;
                for (let j = 0; j < r.words.length; j++) if (!sameWord(name[i + j], r.words[j])) { all = false; break; }
                if (all) best = r;
            }
        }
    }
    return best;
}

// names already worked out — a screen asks about the same services on every render
const remembered = new Map<string, unknown>();
function remember<T>(id: string, work: () => T): T {
    if (remembered.has(id)) return remembered.get(id) as T;
    if (remembered.size > 5000) remembered.clear();
    const v = work();
    remembered.set(id, v);
    return v;
}

/** The field a text names — a category's name, the business's type — or null */
export function domainOf(text: string | null | undefined): Domain | null {
    if (!text) return null;
    return remember(`d\u0000${text}`, () => findDomain(text));
}

function findDomain(text: string): Domain | null {
    if (own(BUSINESS_DOMAIN, text)) return BUSINESS_DOMAIN[text];       // a business type's key
    const name = tokens(text);
    if (!name.length) return null;
    let best: { domain: Domain; size: number } | null = null;
    for (const r of DOMAIN_RULES) if (hasPhrase(name, r.words) && (!best || r.size > best.size)) best = r;
    if (best) return best.domain;
    const term = bestTerm(name);
    return term ? ICON_DOMAIN[term.icon] : null;
}

export type How = "exact" | "keyword" | "context" | "category" | "business" | "default";

/** The icon a service gets by itself — see the order at the top of this file */
export function resolveServiceIcon(serviceName: string, categoryName?: string | null, businessType?: string | null): { key: IconKey; how: How } {
    return remember(`s\u0000${serviceName}\u0000${categoryName ?? ""}\u0000${businessType ?? ""}`,
        () => findServiceIcon(serviceName, categoryName, businessType));
}

function findServiceIcon(serviceName: string, categoryName?: string | null, businessType?: string | null): { key: IconKey; how: How } {
    const name = tokens(serviceName);
    const hit = bestTerm(name);
    if (hit) return { key: hit.icon, how: hit.joined === name.join(" ") ? "exact" : "keyword" };

    const category = categoryName?.trim() ? categoryName : null;
    const business = domainOf(businessType);
    const domain = domainOf(category) ?? business;
    const word = CONTEXT_RULES.find(r => hasPhrase(name, r.words));
    if (word && domain) return { key: word.byDomain[domain] ?? DOMAIN_ICON[domain], how: "context" };

    if (category) {
        const ofCategory = bestTerm(tokens(category));
        if (ofCategory) return { key: ofCategory.icon, how: "category" };
        const d = domainOf(category);
        if (d && d !== "general") return { key: DOMAIN_ICON[d], how: "category" };
    }
    if (business && business !== "general") return { key: DOMAIN_ICON[business], how: "business" };
    return { key: "general", how: "default" };
}

/** A category's icon: its own name, else the icon most of its services have, else the business's field */
export function resolveCategoryIcon(categoryName: string, businessType?: string | null, serviceIcons: readonly (IconKey | null)[] = []): IconKey {
    const name = tokens(categoryName);
    const hit = bestTerm(name);
    if (hit) return hit.icon;
    const d = domainOf(categoryName);
    if (d && d !== "general") return DOMAIN_ICON[d];
    const counts = new Map<IconKey, number>();
    for (const k of serviceIcons) if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
    let top: IconKey | null = null;
    for (const [k, n] of counts) if (!top || n > counts.get(top)!) top = k;
    if (top) return top;
    const business = domainOf(businessType);
    return business && business !== "general" ? DOMAIN_ICON[business] : "general";
}

export type IconChoice = { name: string; category?: string | null; icon_mode?: IconMode | string | null; icon_key?: string | null };

/** The icon a service shows — the owner's pick, none, or the one picked by itself. null = no icon */
export function serviceIconKey(service: IconChoice, businessType?: string | null): IconKey | null {
    if (service.icon_mode === "none") return null;
    if (service.icon_mode === "custom" && isIconKey(service.icon_key)) return service.icon_key;
    return resolveServiceIcon(service.name, service.category, businessType).key;
}

/** Every word that leads to an icon — the picker's search finds "ג'ל" under the polish bottle */
export function iconWords(key: IconKey): string[] {
    return TERMS.filter(([icon]) => icon === key).flatMap(([, list]) => list as string[]);
}

/** How many words the library knows (the owner asked for 150 at least) */
export function libraryCounts(): { icons: number; terms: number; contextWords: number; fieldWords: number } {
    return {
        icons: ICON_KEYS.length,
        terms: TERMS.reduce((n, [, list]) => n + list.length, 0),
        contextWords: CONTEXT.reduce((n, [list]) => n + list.length, 0),
        fieldWords: Object.values(DOMAIN_WORDS).reduce((n, list) => n + (list?.length ?? 0), 0),
    };
}
