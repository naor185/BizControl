// ויקי's voice in the guide (components/tour/TourProvider). The owner records each sentence of the recording script
// (on the owner's Desktop: "ויקי - טקסטים להקלטה.txt", clips 01–68) and the files go to web/public/viki-voice/NN.mp3 (mono,
// 96k). A clip belongs to one thing the guide says: a path's welcome (the path's id), a step's opening (the step's id),
// what to do on its screen (step:target), the praise (step:done), a path's end (path:finish) and the offer of the
// next path (path:next) — one clip, or a few said one after the other ("23 24"). Only recorded clips are listed — the
// rest stay text only.

import { currentLocale } from "@/lib/i18n";

export const VOICE: Record<string, string> = {
    owner_start: "01",
    business: "02",
    "business:logo-upload": "03",
    "business:business-address": "04",
    "business:done": "05",
    service: "06",
    "service:service-new": "07",
    "service:service-form": "08",
    "service:done": "09",
    client: "10",
    "client:client-new": "11",
    "client:client-form": "12",
    "client:done": "13",
    appointment: "14",
    "appointment:calendar-grid": "15",
    "appointment:appointment-new": "16",
    "appointment:type-appointment": "17",
    // Clip 18 names the previous save button; wait for updated narration.
    "appointment:done": "19",
    payment: "20",
    "payment:pay-bit": "21",
    "payment:done": "22",
    "owner_start:finish": "23",
    "owner_start:next": "23",          // "כל הכבוד, סיימת…" — then 24, the offer of "ההודעות ללקוחות", once it's recorded
    owner_messages: "25",
    messages_where: "26",
    "messages_where:msg-card": "27",
    messages_off: "28",
    "messages_off:msg-switch": "29",
    messages_text: "30",
    "messages_text:msg-edit": "31",
    "messages_text:msg-editor": "32",
    "messages_text:msg-preview": "33",
    messages_optout: "34",
    "messages_optout:msg-marketing": "35",
    "owner_messages:finish": "36",
    "owner_messages:next": "36 37",
    owner_workday: "38",
    pos_sale: "39",
    "pos_sale:pos-services": "40",
    "pos_sale:pos-pad": "41",
    "pos_sale:pos-add": "42",
    // Clip 43 names the previous checkout button; wait for updated narration.
    "pos_sale:done": "44",
    deposit: "45",
    "deposit:calendar-grid": "46",
    "deposit:deposit-approve": "47",
    "deposit:deposit-confirm": "48",
    "deposit:done": "49",
};

// The clips are the owner's voice in Hebrew — in English the guide is text only (no speaker, nothing said).
const hebrew = (): boolean => currentLocale() === "he";

const clipsOf = (key: string): string[] => (VOICE[key] ? VOICE[key].split(" ").map(n => `/viki-voice/${n}.mp3`) : []);

/** Whether a path has any recorded clip — its welcome, its end, or one of its steps. */
export const hasVoice = (tourId: string, stepIds: string[]): boolean =>
    hebrew() && Object.keys(VOICE).some(k => { const head = k.split(":")[0]; return head === tourId || stepIds.includes(head); });

const KEY = "viki_voice";
export const voiceOn = (): boolean => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } };
export const saveVoiceOn = (on: boolean): void => { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* fine */ } };

// One voice for the whole app: the guide is mounted again on every screen, and she shouldn't repeat herself or talk
// over herself. A clip counts as said once it was heard to the end — one cut short is said again (the owner,
// 2026-12-03: moving to the next step she lost words and started in the middle).
const said = new Set<string>();
let playing: HTMLAudioElement | null = null;
let playingKey: string | null = null;
let queue: { k: string; src: string }[] = [];
let last: string[] = [];
const headOf = (key: string): string => key.split(":")[0];

// How fast she talks — x1, x1.5 or x2, like a voice message (the owner, 2026-11-23); kept on this device. A change
// applies at once, to the sentence she is saying too.
export const SPEEDS: number[] = [1, 1.5, 2];
const SPEED_KEY = "viki_speed";
export const voiceSpeed = (): number => {
    try { const v = Number(localStorage.getItem(SPEED_KEY)); return SPEEDS.includes(v) ? v : 1; } catch { return 1; }
};
export const saveVoiceSpeed = (v: number): void => {
    try { localStorage.setItem(SPEED_KEY, String(v)); } catch { /* fine */ }
    if (playing) playing.playbackRate = v;
};

/** Said already — or being said, or waiting its turn right now. */
export const alreadySaid = (key: string): boolean => said.has(key) || playingKey === key || queue.some(c => c.k === key);
export const forgetSaid = (): void => said.clear();
/** A step gone back to — she says it again from its beginning. */
export const forgetStep = (stepId: string): void => { [...said].forEach(k => { if (headOf(k) === stepId) said.delete(k); }); };
export const stopVoice = (): void => {
    queue = [];
    playing?.pause();
    playing = null;
    playingKey = null;
};

const talking = (): boolean => !!playing && !playing.paused && !playing.ended;

function playNext(held: (yes: boolean) => void): void {
    const clip = queue.shift();
    if (!clip) { playing = null; playingKey = null; return; }
    const a = new Audio(clip.src);
    a.preload = "auto";
    a.defaultPlaybackRate = a.playbackRate = voiceSpeed();
    playing = a;
    playingKey = clip.k;
    a.onended = () => {
        if (playing !== a) return;
        if (!queue.some(c => c.k === clip.k)) said.add(clip.k);      // heard to its end (all its clips)
        playNext(held);
    };
    a.play().then(() => held(false)).catch(() => held(true));
}

/** Says the clips one after the other (what isn't recorded is skipped); `held` — the browser held the sound back
 *  until a tap. Still talking about the same step — she ends her sentence and goes on to these; another step — she
 *  stops and starts it from its beginning. */
export function say(keys: string[], held: (yes: boolean) => void): void {
    if (!hebrew()) return;
    const want = keys.filter(k => VOICE[k]);
    if (!want.length) return;
    last = want;
    const clips = want.flatMap(k => clipsOf(k).map(src => ({ k, src })));
    if (talking() && playingKey && headOf(playingKey) === headOf(want[0])) {
        queue = [...queue.filter(c => !want.includes(c.k)), ...clips.filter(c => c.k !== playingKey)];
        return;
    }
    stopVoice();
    queue = clips;
    playNext(held);
}

/** What she said last, again — after the browser held it back. */
export const sayAgain = (held: (yes: boolean) => void): void => say(last, held);
