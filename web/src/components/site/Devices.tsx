// The frames the site shows the app in — a laptop, a phone, a browser window — drawn in CSS (app/(site)/site.css).
// The pictures inside are real screens of the app with made-up data only (web/public/site, from
// tests/sandbox/site-shots.spec.ts).

type Pic = { src: string; alt: string; priority?: boolean };

const img = ({ src, alt, priority }: Pic, w: number, h: number) => (
    // eslint-disable-next-line @next/next/no-img-element -- ready-made WebP at twice the pixels; no resizing service needed
    <img src={src} alt={alt} width={w} height={h} loading={priority ? "eager" : "lazy"} decoding="async"
         {...(priority ? { fetchPriority: "high" as const } : {})} />
);

export function Laptop(p: Pic) {
    return (
        <div className="s-laptop">
            <div className="s-laptop__screen">{img(p, 2880, 1800)}</div>
            <div className="s-laptop__base" aria-hidden />
        </div>
    );
}

export function Phone(p: Pic) {
    return <div className="s-phone">{img(p, 1170, 2532)}</div>;
}

export function Browser({ url, ...p }: Pic & { url: string }) {
    return (
        <div className="s-browser">
            <div className="s-browser__bar" aria-hidden>
                <span className="s-browser__dots"><i /><i /><i /></span>
                <span className="s-browser__url">{url}</span>
            </div>
            {img(p, 2880, 1800)}
        </div>
    );
}
