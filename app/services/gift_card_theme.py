# Gift-card branding follows the platform Super Admin palette.
import re

DEFAULT = {"primary": "#733912", "background": "#ffffff", "surface": "#ffffff", "text": "#1c2321", "text_muted": "#5a6561"}
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

def rgb(value):
    return tuple(int(value[i:i+2], 16) for i in (1,3,5))

def hex_color(values):
    return "#" + "".join(f"{v:02x}" for v in values)

def mix(a, b, weight):
    return hex_color(tuple(round(x*(1-weight)+y*weight) for x,y in zip(rgb(a),rgb(b))))

def luminance(value):
    def channel(n):
        s=n/255
        return s/12.92 if s<=0.04045 else ((s+0.055)/1.055)**2.4
    r,g,b=map(channel,rgb(value))
    return .2126*r+.7152*g+.0722*b

def contrast(a,b):
    hi,lo=sorted((luminance(a),luminance(b)),reverse=True)
    return (hi+.05)/(lo+.05)

def readable(color, background):
    if contrast(color, background)>=4.5:
        return color
    end=max(("#000000","#ffffff"),key=lambda c: contrast(c,background))
    for i in range(1,21):
        candidate=mix(color,end,i/20)
        if contrast(candidate,background)>=4.5:
            return candidate
    return end

def palette_from_theme(theme=None):
    src=theme or {}
    clean={k: str(src.get(k)).lower() if HEX.fullmatch(str(src.get(k))) else v for k,v in DEFAULT.items()}
    surface=clean["surface"]
    tint=mix(surface,clean["primary"],.08)
    line=mix(surface,clean["text"],.18)
    on_primary=max(("#000000","#ffffff"),key=lambda c: contrast(c,clean["primary"]))
    return {**clean,"text":readable(clean["text"],surface),"muted":readable(clean["text_muted"],surface),
        "brand_text":readable(clean["primary"],surface),"tint":tint,"tint_text":readable(clean["primary"],tint),
        "line":line,"on_primary":on_primary,"success":readable("#146c43",surface),
        "canvas_text":readable(clean["text"],clean["background"])}

def platform_gift_palette(db):
    # Reuse the same public theme resolver as the app; no parallel settings.
    try:
        from app.api.public_routes import get_public_platform_theme
        return palette_from_theme(get_public_platform_theme(db).model_dump())
    except Exception:
        return palette_from_theme()

def voucher_palette(palette=None):
    p=palette or palette_from_theme()
    return {k:rgb(v) for k,v in {
        "bg_top":p["background"],"bg_bottom":p["background"],"outer_border":p["line"],
        "banner_title":readable(p["primary"],p["background"]),"banner_sub":p["canvas_text"],
        "panel_fill":p["surface"],"panel_border":p["line"],"panel_text":p["text"],"panel_muted":p["muted"],
        "accent":p["brand_text"],"code_fill":p["primary"],"code_text":p["on_primary"],"bonus_text":p["success"]
    }.items()}
