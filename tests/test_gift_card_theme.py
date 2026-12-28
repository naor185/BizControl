
from app.services.gift_card_theme import palette_from_theme, voucher_palette, contrast, rgb

def test_platform_theme_gift_colors():
    for primary in ("#733912","#09a3cf","#ffffff","#111111"):
        p=palette_from_theme({"primary":primary,"surface":"#ffffff","background":"#ffffff"})
        assert p["primary"]==primary
        assert contrast(p["on_primary"],primary)>=4.5
        assert contrast(p["brand_text"],p["surface"])>=4.5
        assert contrast(p["tint_text"],p["tint"])>=4.5
        assert voucher_palette(p)["code_fill"]==rgb(primary)

def test_invalid_css_colors_fall_back_and_dark_surface_remains_readable():
    p=palette_from_theme({"primary":"#123456;bad","surface":"#161616","background":"#101010","text":"#222222","text_muted":"#444444"})
    assert p["primary"]=="#733912"
    assert contrast(p["text"],p["surface"])>=4.5
    assert contrast(p["muted"],p["surface"])>=4.5
    assert contrast(p["canvas_text"],p["background"])>=4.5
